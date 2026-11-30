"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "예측관" },
  { href: "/simulate", label: "관객 만나기" },
  { href: "/evidence", label: "예측 근거" },
];

export default function Nav() {
  const path = usePathname();
  return (
    <header className="nav">
      <nav className="wrap" aria-label="주요 메뉴">
        <Link href="/" className="brand">댓글 관객석</Link>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="link" aria-current={path === l.href ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
