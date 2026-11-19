import { auth } from "@/auth";
import { redirect } from "next/navigation";

const TRAINING_ADMINS = new Set(["felipe.anastacio1904@gmail.com","felipinho.anastacio13@gmail.com"]);

export default async function TrainingLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();

  if (!email || !TRAINING_ADMINS.has(email)) {
    redirect("/");
  }

  return children;
}
