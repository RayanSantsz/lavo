"use server";

import { cookies } from "next/headers";

const COOKIE_NAME = "lavo_theme";

export async function setThemeAction(theme: "light" | "dark") {
  const store = await cookies();
  store.set(COOKIE_NAME, theme, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
    httpOnly: true,
  });
}
