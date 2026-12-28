'use strict';
// Same installed entry points and fixtures on both engines. Chromium is
// the default CI browser, WebKit is an additional opt-in mobile check.
const webkit=process.env.ORBIT_MOBILE_BROWSER==='webkit';
const launch=webkit
  ? ()=>require('playwright-core').webkit.launch({headless:true,executablePath:process.env.WEBKIT_EXECUTABLE})
  : require('./pve-browser.cjs').launch;
module.exports={launch,webkit};
