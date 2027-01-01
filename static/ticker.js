// Keeps time for the live screen. Browsers slow down a page's own timers when the game covers it, but not these.
setInterval(() => postMessage(0), 60);
