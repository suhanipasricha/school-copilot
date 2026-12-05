import "./globals.css";
import type { Metadata } from "next";
import Shell from "./components/Shell";

export const metadata: Metadata = {
  title: "School Knowledge Copilot",
  description: "Role-aware, secure multi-user RAG for a school. Access is enforced by the database.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
