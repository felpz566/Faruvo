export const FARUVO_ADMIN_EMAILS = [
  "felipe.anastacio1904@gmail.com",
  "felipinho.anastacio13@gmail.com",
] as const;

const adminEmailSet = new Set<string>(FARUVO_ADMIN_EMAILS);

export function isFaruvoAdmin(email: string | null | undefined): boolean {
  return typeof email === "string" && adminEmailSet.has(email.trim().toLowerCase());
}
