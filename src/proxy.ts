import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

// Keeps the staff session fresh and sends signed-out visitors to the sign-in
// page. The real checks are in each page and in the database.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, headers) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  const open = ["/staff/login", "/staff/forgot-password", "/staff/set-password"].includes(request.nextUrl.pathname);
  if (!data?.claims && !open) return NextResponse.redirect(new URL("/staff/login", request.url));
  return response;
}

export const config = { matcher: ["/staff", "/staff/:path*"] };
