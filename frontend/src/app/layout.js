import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const sans = Space_Grotesk({
    subsets: ["latin"],
    variable: "--font-sans"
});

const mono = JetBrains_Mono({
    subsets: ["latin"],
    variable: "--font-mono"
});

export const metadata = {
    title: "RAG Code Intelligence Studio",
    description: "VS Code-like AI code intelligence with citation-aware RAG"
};

export default function RootLayout({ children }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
                {children}
            </body>
        </html>
    );
}
