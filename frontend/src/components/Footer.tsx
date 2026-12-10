import { BookOpen, Code } from "lucide-react";
import { Link } from "react-router-dom";

import { Mark } from "./Mark";

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-sm text-muted">
        <span className="inline-flex items-center gap-2 text-fg">
          <Mark size={20} />
          <span className="font-display font-medium">Scriven</span>
        </span>
        <span>Signed once, paid once. Built on ContractsLibrary for the Cardano DevX Hackathon.</span>
        <Link to="/docs" className="ml-auto inline-flex items-center gap-1.5 hover:text-fg">
          <BookOpen className="h-4 w-4" aria-hidden /> Docs
        </Link>
        <a
          href="https://github.com/AustinChris1/scriven"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-fg"
        >
          <Code className="h-4 w-4" aria-hidden /> Source
        </a>
      </div>
    </footer>
  );
}
