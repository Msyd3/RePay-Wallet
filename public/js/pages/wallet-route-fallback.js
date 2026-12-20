'use strict';
const approval = location.pathname.match(/^\/approval\/([a-f0-9]{32})\/?$/i);
if (approval) location.replace('/summary/?id=' + encodeURIComponent(approval[1].toLowerCase()));
