import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MCP AI Assistant",
  description: "AI-powered task management assistant",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
