# Wallet integration with RePay-POC

Arabic-first wallet with responsive English/Arabic views. The wallet should live as its own module in RePay-POC, served on wallet.repay.sa with same-origin authentication and one authoritative customer ID shared by the conversation application and the OS. The existing GitHub Pages deployment remains transitional until a verified backend and custom domain cutover are ready. Preserve /summary/?id=... and the root legacy id redirect.

## Trust boundaries
- Profile is resolved exclusively from an authenticated session on the backend; never accept user IDs directly from the client for authorization. Resolve verified phone to existing RePay customer ID instead of creating another account.
- Wallet and Agent/MCP share opaque IDs and minimal operation metadata, not card data. MCP may initiate an intent, read its status, and request a user approval URL. No PAN, CVV, OTP or vault decrypt operation is exposed as a tool.
- RePay-operated vault is a separate security boundary, with encrypted PAN, expiry/name where necessary, envelope keys in separately controlled KMS/HSM, user-bound operations, retention/deletion, redacted logs, and independent audit before any production card collection. Never store CVV for future use. Bank verification happens on the bank/merchant's secure page.
- An isolated checkout worker may autofill only a verified merchant checkout, after a server-bound approval for the merchant, exact total, currency and a one-time transaction. No credential returned to the model or browser agent; do not expose arbitrary origin autofill. Refuse when the checkout changes or approval expires. Keep real payment disabled until verified and tested.
- Build and profile screens are preview-only wherever the authentication and vault endpoints are not connected. Do not infer payment success from a query parameter. Legacy transfer pilot behavior is separate.

## Card vault wiring
The existing add-card, cards, and approval screens talk to RePay-POC when `GET /api/wallet/vault/status` returns `enabled: true`. Split-frontend calls send `Authorization: Bearer <session>`, `Origin: https://wallet.repay.sa`, and `X-CSRF-Token` on mutations. Add-card posts `{cardholderName,number,expiry}` as `MM/YY` and never sends CVV. The add-card CVV field stays on the device and is cleared after save. The cards list shows the original card rows with brand and last4, and card details keep the original card artwork. Delete uses `DELETE /api/wallet/vault/cards/{id}`. `/approval/{id}` loads the quote and posts approve/deny with the bound merchant, amount, currency, and quote version. The approval page shows the same CVV box as add-card above Approve/Deny. Approve stays on the right and Deny on the left in Arabic and English. The request bubble is removed. Agent, Merchant, and Product sit in a gray box above the saved card, and a row is hidden when its value is null. Change card opens `/cards/?select=1&return=/approval/{id}/`; tapping a card returns with `cardId`. Approve sends that same `cardId` to assertion-options and to the decision, together with the WebAuthn assertion. Approve sends `cvv` only when the customer typed one, and requires a valid CVV when `requiresCvv` is true. If `passkeyRegistered` is false, Approve first registers a passkey, then requests assertion options and sends the WebAuthn assertion as `webauthn`. Deny never sends CVV or WebAuthn. If assertion options return 404, Approve continues without WebAuthn so the page still works before the backend is deployed. A cancelled or invalid verification keeps the page and asks the customer to try again. The CVV is masked, kept off storage, and cleared after submit. If the payment status becomes `needs_customer_action`, the wallet opens `/approval/{id}/verify/` on the existing OTP frame and posts the code to `/api/wallet/approvals/{id}/challenge`. Expired requests go to `/expired/`; reused or failed requests go to `/failure/`.

When the vault flag is off, the public-beta test-card picker stays in place.

## Agent linking
The `/agents/` page shows the MCP URL `https://mcp.repay.sa/mcp` and opens each agent's connector page. Connected agents come from `GET /api/wallet/agents/connections` and can be removed with `DELETE /api/wallet/agents/connections/{id}`. If that list returns 404, the connected state stays hidden. OAuth consent is `/oauth/consent/?request={id}`: the wallet loads the request, and Allow or Deny posts the decision then follows `redirectUrl`.

## Agent payments
`/transactions/` loads `GET /api/wallet/payments?limit=&cursor=` and shows every agent payment, newest first, in the existing transaction rows. Each row shows the agent, merchant, product, SAR amount, card brand and last4, time, and status. Unsuccessful rows show `failureReasonLabel` for the current language. Tapping a completed row opens the existing details sheet and can refresh from `GET /api/wallet/payments/{id}`. A `pending` or `needs_cvv` row opens `approvalUrl`. If the payments list returns 404, the page keeps the previous unavailable message. An empty list shows the empty state.

## Local RePay-POC
1. Check out `Msyd3/RePay-POC` branch `cursor/card-vault-ai-autofill-9a6f`.
2. Set `RePay__WalletAuthEnabled=true`, `RePay__WalletCardVaultEnabled=true`, `RePay__WalletSplitFrontendEnabled=true`, a base64 32-byte `RePay__WalletCardVaultKey`, and optionally `RePay__WalletMcpEnabled=true`.
3. Run the POC API. This wallet client pins split calls to `https://mcp.repay.sa` when the page origin is `https://wallet.repay.sa`. For a local API, serve this frontend on the POC wallet host so `/api/` is same-origin, or reverse-proxy `/api` to the local POC.
4. Sign in, open Cards → Add card, save a test PAN such as `4000000000000002` with expiry `12/30`, then open the `/approval/{id}` URL returned by MCP `repay_pay`.

## Migration gate
1. Implement a real authenticated wallet session and profile API in POC on a shared user ID.
2. Add isolated vault and checkout services with test cards only and enforce single-use approval/idempotency.
3. Validate access control, expiry, amount/merchant binding and no payment-data leakage; obtain the relevant security/compliance review.
4. Host the wallet frontend at wallet.repay.sa on the backend and switch DNS only after verifying the old summary links and new routes; retire the old static repository after verifying production.
