import { NextResponse, type NextRequest } from 'next/server';

// 1. "/" for signed-in people. 2. Browser calls to /api/* are forwarded to the Go API at request time, so the API's httpOnly
// auth cookies are first-party for the website. API_INTERNAL_URL is read at runtime, which keeps
// one Docker image usable in every environment.
export function proxy(request: NextRequest) {
  // Signed-in people open the web app instead of the landing page (still at /gioi-thieu). The cookie is only a
  // hint: /hoc asks the API, and with a dead session it stays there and offers to sign in, so nothing loops.
  if (request.nextUrl.pathname === '/') {
    if (!request.cookies.has('refresh_token')) return NextResponse.next();
    const app = NextResponse.redirect(new URL('/hoc?vao=1', request.url));
    app.headers.set('Cache-Control', 'no-store');
    return app;
  }
  // Set the path on a fixed base instead of resolving it against one: `new URL('//evil.com/x', base)`
  // would switch host and leak the auth cookies to it.
  const url = new URL(process.env.API_INTERNAL_URL ?? 'http://localhost:8080');
  url.pathname = '/' + request.nextUrl.pathname.replace(/^\/api\/*/, '');
  url.search = request.nextUrl.search;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/', '/api/:path*'],
};
