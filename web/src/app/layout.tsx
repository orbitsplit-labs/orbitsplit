import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { WalletModal } from "@/components/WalletModal";
import { WalletProvider } from "@/components/WalletProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrbitSplit — Chain-Agnostic Group Settlement on Stellar",
  description:
    "Split shared expenses and settle balances in one clean asset on Stellar via Direct transfer, Soroswap Aggregator, or Circle CCTP.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <WalletProvider>
          <Navbar />
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            {children}
          </main>
          <WalletModal />
        </WalletProvider>
      </body>
    </html>
  );
}
