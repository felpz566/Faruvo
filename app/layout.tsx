import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Faruvo",
  description: "Seu espaço para pensar, pesquisar e criar.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
