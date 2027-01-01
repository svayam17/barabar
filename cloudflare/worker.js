// Shows the Splitright app at soconn.in/splitright. Everything else on the website is left alone.
const APP = "barabar-beryl.vercel.app";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!/^\/splitright(\/|$)/.test(url.pathname)) return fetch(request);
    if (url.pathname === "/splitright/") url.pathname = "/splitright";
    if (url.protocol === "http:") { url.protocol = "https:"; return Response.redirect(url.toString(), 301); } // sign-in needs https
    const visitor = request.headers.get("cf-connecting-ip") || "";
    url.protocol = "https:";
    url.hostname = APP;
    url.port = "";
    const onward = new Request(new Request(url, request), { redirect: "manual" });
    onward.headers.set("x-visitor", visitor); // so one person's wrong tries don't lock out everyone
    return fetch(onward);
  },
};
