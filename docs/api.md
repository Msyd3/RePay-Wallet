# API contract

كل المسارات على نفس النطاق، JSON، وجميع الردود الحساسة `Cache-Control: no-store`. حالات 401 للحساب غير المسجّل و403 لغير المصرح. لا تعتمد على حماية صفحة HTML؛ بيانات API هي التي يجب أن تُحمى. يجب التحقق من كل المدخلات على الخادم.

| Method | Route | Request / response |
|---|---|---|
| GET | `/api/session` | `{csrfToken}`؛ متاح أيضًا قبل الدخول لجلسة ما قبل المصادقة |
| POST | `/api/auth/otp/request` | `{phone:"+966..."}` → `{status:"sent",challengeId}` |
| POST | `/api/auth/otp/resend` | `{challengeId}` → `{status:"sent",challengeId?}` |
| POST | `/api/auth/otp/verify` | `{challengeId,code}` → `{status:"verified"}` مع cookie جلسة جديدة |
| POST | `/api/auth/logout` | إبطال الجلسة وحذف cookie؛ 204 |
| GET | `/api/profile` | `{fullName,email,phone}` |
| PATCH | `/api/profile` | نفس الحقول → البيانات المحفوظة المعتمدة |
| GET | `/api/wallet` | `{displayName,balanceMinor,transactions:[...]}` |
| GET | `/api/transactions/{id}` | تفاصيل العملية والحالة الموضحة أدناه |
| POST | `/api/transactions/{id}/cancel` | `{status:"cancelled"}` بعد التحقق من صلاحية الإلغاء |
| GET | `/api/wallet/vault/status` | `{enabled,storesCvv:false,mcp}`؛ حفظ البطاقة يظهر فقط عندما `enabled` تكون true |
| GET | `/api/wallet/vault/cards` | `{cards:[{id,brand,last4,expiryMonth,expiryYear,agentEnabled?}]}` بطاقات مخفية فقط. غياب `agentEnabled` يُعامل كـ false |
| PATCH | `/api/wallet/vault/cards/{id}` | `{agentEnabled:boolean}` → `{id,brand,last4,expiryMonth,expiryYear,agentEnabled}`. 403 بدون CSRF، 404 لبطاقة غير موجودة، 400 `{error:"invalid_agent_enabled"}` |
| POST | `/api/wallet/vault/cards` | `{cardholderName,number,expiry:"MM/YY"}` → `{id,brand,last4,expiryMonth,expiryYear}`. لا يُرسل CVV ولا يُعاد رقم البطاقة كاملًا |
| DELETE | `/api/wallet/vault/cards/{id}` | 204 عند الحذف؛ 404 إذا لم تكن البطاقة لهذا الحساب |
| GET | `/api/wallet/approvals/{id}` | `{id,merchantId,merchantName,cardId,brand,last4,agentEnabled,agentName,productName,passkeyRegistered,amountMinor,currency,quoteVersion,status,expiresAt,requiresCvv?}` |
| GET | `/api/wallet/passkeys` | `[{id,createdAt,lastUsedAt,label}]` |
| DELETE | `/api/wallet/passkeys/{id}` | 204. آخر بصمة تُرفض بـ 409 `{error:"last_passkey"}` عندما تكون الموافقة بالبصمة مطلوبة |
| POST | `/api/wallet/passkeys/register/options` | خيارات WebAuthn JSON (`challenge` و`user.id` بترميز base64url). اختياري `{replaceExisting:true}` |
| POST | `/api/wallet/passkeys/register/verify` | `{credential,replaceExisting?}` → `{ok:true}` |
| POST | `/api/wallet/approvals/{id}/assertion-options` | اختياري `{cardId}`. إن حُذف يُربط التحدي ببطاقة الدفع الحالية. 404 يعني أن الخادم لم ينشر التحقق بعد |
| POST | `/api/wallet/approvals/{id}/decision` | `{merchantId,amountMinor,currency,quoteVersion,decision:"approve"\|"deny",cvv,cardId?,webauthn}` للموافقة. CVV مطلوب دائمًا: 3 أرقام، أو 4 لـ Amex. `cardId` يجب أن يطابق البطاقة المربوطة في assertion-options، والبطاقة يجب أن تكون مفعّلة لشراء الوكيل. الرفض لا يرسل `cvv` أو `cardId` أو `webauthn`. الموافقة لا تتم دون تحقق WebAuthn. أخطاء 400: `webauthn_required` و`webauthn_invalid` و`{error:"card_not_allowed"}` و`{status:"invalid_cvv"}` |
| GET | `/api/wallet/agents/connections` | `[{id,clientName,createdAt,lastUsedAt}]`. 404 إذا لم يُنشر الربط بعد |
| GET | `/api/wallet/payments?limit=&cursor=` | `{payments:[{id,createdAt,updatedAt,status,failureReason,failureReasonLabel:{ar,en} or null,agentName,agentVerified,agentKey,merchantName,merchantHost,productName,amountMinor,currency,cardBrand,cardLast4,paymentReference,approvalUrl}],nextCursor}`. الحالات: `pending`, `needs_cvv`, `needs_customer_action`, `filled`, `failed`, `denied`, `expired`. 404 يُبقي سجل العمليات غير متاح |
| GET | `/api/wallet/payments/{id}` | نفس كائن العملية |
| GET | `/api/wallet/handoff/{id}` | `{id,status,reason,merchantHost,expiresAt,viewport:{width:390,height:844}}` |
| GET | `/api/wallet/handoff/{id}/stream` | WebSocket: الخادم يرسل إطار JPEG أو `{type:"paused",reason:"card_entry"}`، والمحفظة ترسل tap أو scroll أو text |
| GET | `/api/wallet/handoff/{id}/events` | SSE بنفس رسائل الإطار عند تعذر WebSocket |
| POST | `/api/wallet/handoff/{id}/input` | `{type:"tap",x,y}` أو `{type:"scroll",deltaY}` أو `{type:"text",text}` مع CSRF |
| POST | `/api/wallet/handoff/{id}/complete` | `{status:"needs_customer_action",reason}` أو `{status:"pending",approvalUrl}` |
| DELETE | `/api/wallet/agents/connections/{id}` | فصل وكيل مربوط |
| GET | `/api/wallet/oauth/requests/{id}` | `{requestId,clientName,clientUri?,logoUri?,redirectHost,scopes:['wallet.pay'],expiresAt}` |
| POST | `/api/wallet/oauth/requests/{id}/decision` | `{decision:"allow"\|"deny"}` → `{redirectUrl}` |
| GET | `/api/wallet/approvals/{id}/challenge` | `{type,prompt,fields[],screenshot?}` |
| POST | `/api/wallet/approvals/{id}/challenge` | `{code}` أو `{fields}` |

طلبات التعديل ترسل `X-CSRF-Token` من `/api/session`. يجب أن يربطه الخادم بالجلسة ويتحقق من Origin. OTP من 6 أرقام، مع مهلة إعادة إرسال دقيقة تُفرض من الخادم، وحدود المحاولات والمعدل والانتهاء واستخدام واحد. العداد في الواجهة للعرض فقط.

`challengeId` و`id`: معرّفات مبهمة من أحرف إنجليزية/أرقام/underscore/hyphen، حتى 160 حرفًا. لا تمنح معرفة المعرّف صلاحية قراءة بيانات العميل.

## Wallet item

```json
{"direction":"incoming","name":"علي","note":"قطّة عشا","fromPhone":"054XXXX009","toPhone":"054XXXX909","amountMinor":2500,"createdAt":"2026-06-26T07:00:00Z"}
```

اتجاه العملية `incoming` أو `outgoing`. مبالغ SAR بأعداد صحيحة بالهللات. `balanceMinor` غير سالب. حدد الرد بحد أقصى 500 عملية مع سياسة pagination للخادم قبل التوسع. الأرقام المعروضة يجب أن تكون مخفية حسب السياسة.

## Transaction / receipt

```json
{"id":"opaque-id","status":"pending","amountMinor":18000,"currency":"SAR","accountName":"محمد","sender":{"name":"محمد السيد","phone":"054XXXX449"},"recipient":{"name":"سيد أحمد","phone":"05XXXXXX49"}}
```

الحالات `pending`, `paid`, `failed`, `cancelled`. النتيجة المالية تُستمد من حالة الخادم فقط. تأكيد الدفع من مزوّد موثوق وwebhook متحقق منه، ولا يُعتبر فتح success.html أو معاملة URL دليلًا على الدفع.

## Profile changes

تغيير رقم الجوال أو البريد يحتاج تحققًا من ملكية القيمة الجديدة قبل حفظها كهوية موثّقة. `onSaveProfile` لا يجب أن يعيد نجاحًا نهائيًا إلا بعد تحقق السياسة المطلوبة. لا تسمح بتغيير هويات حساسة بمجرد قيمة من المتصفح.

## Avatars

Only the ten bundled Remoji images are allowed. Profile, wallet and transaction parties return `avatar: {id: "remoji-01"}` through `remoji-10`. The backend must assign and persist a random allowed ID when creating a user, and validate the same allowlist on PATCH /api/profile. Profile editing offers only these ten choices; letters, emoji, colors and uploads are removed. Until a backend-provided avatar exists, the frontend assigns a random image and persists it per user on this device. Cross-device assignment requires the backend field. Images are served locally from assets/avatars/.
