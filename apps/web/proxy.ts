import { NextResponse, type NextRequest } from 'next/server';

// Browser calls to /api/* are forwarded to the Go API at request time, so the API's httpOnly
// auth cookies are first-party for the website. API_INTERNAL_URL is read at runtime, which keeps
// one Docker image usable in every environment.
export function proxy(request: NextRequest) {
  // Set the path on a fixed base instead of resolving it against one: `new URL('//evil.com/x', base)`
  // would switch host and leak the auth cookies to it.
  const url = new URL(process.env.API_INTERNAL_URL ?? 'http://localhost:8080');
  url.pathname = '/' + request.nextUrl.pathname.replace(/^\/api\/*/, '');
  url.search = request.nextUrl.search;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: '/api/:path*',
};
