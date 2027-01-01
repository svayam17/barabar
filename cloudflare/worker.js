// Shows the Splitright app at soconn.in/splitright. Everything else on the website is left alone.
const APP = "barabar-beryl.vercel.app";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!/^\/splitright(\/|$)/.test(url.pathname)) return fetch(request);
    if (url.pathname === "/splitright/") url.pathname = "/splitright";
    url.protocol = "https:";
    url.hostname = APP;
    url.port = "";
    return fetch(new Request(new Request(url, request), { redirect: "manual" }));
  },
};
