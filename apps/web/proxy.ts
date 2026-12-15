import { NextResponse, type NextRequest } from 'next/server';

// Browser calls to /api/* are forwarded to the Go API at request time, so the API's httpOnly
// auth cookies are first-party for the website. API_INTERNAL_URL is read at runtime, which keeps
// one Docker image usable in every environment.
export function proxy(request: NextRequest) {
  const target = process.env.API_INTERNAL_URL ?? 'http://localhost:8080';
  const url = new URL(
    request.nextUrl.pathname.replace(/^\/api/, '') + request.nextUrl.search,
    target,
  );
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: '/api/:path*',
};
