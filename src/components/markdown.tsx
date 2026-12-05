import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { MarkdownImage } from "./markdown-image";

/** Renders untrusted Markdown safely: raw HTML is not rendered, URLs are sanitized, and remote images wait for a click. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose-note", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
          // Pictures from other sites wait for a click, so merely opening a note can't phone home.
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          img: ({ node, src, alt }) => <MarkdownImage src={src} alt={alt} />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
