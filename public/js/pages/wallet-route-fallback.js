'use strict';
const approval = location.pathname.match(/^\/approval\/([a-f0-9]{32})\/?$/i);
const verify = location.pathname.match(/^\/approval\/([a-f0-9]{32})\/verify\/?$/i);
if (verify) location.replace('/approval/?id=' + encodeURIComponent(verify[1].toLowerCase()) + '&verify=1');
else if (approval) location.replace('/approval/?id=' + encodeURIComponent(approval[1].toLowerCase()));
else if (/^\/oauth\/consent\/?$/i.test(location.pathname)) location.replace('/oauth/consent/' + location.search);
