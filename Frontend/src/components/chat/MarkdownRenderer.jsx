import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Check, Copy, Download } from "lucide-react";
import "./MarkdownRenderer.scss";

// Generated image ko wrapper aur floating download button ke saath render kar rahe hain
const MarkdownImage = ({ src, alt }) => {
  const handleDownload = async () => {
    if (!src) return;
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("Failed to fetch image");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "aurora-image.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      // CORS ya fetch fail hone par image ko naye tab me khol rahe hain
      window.open(src, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <span className="markdown-image-wrapper">
      <img src={src} alt={alt || "Generated Image"} />
      <button
        type="button"
        className="markdown-image-download"
        onClick={handleDownload}
        aria-label="Download image"
        title="Download image"
      >
        <Download size={16} strokeWidth={2} />
      </button>
    </span>
  );
};

const CodeBlock = ({ language, value }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard write failed silently
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span className="md-code-lang">{language || "code"}</span>
        <button
          type="button"
          className="md-code-copy-btn"
          onClick={handleCopy}
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check size={13} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || "text"}
        style={oneDark}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: "14px 16px",
          background: "rgba(7, 7, 11, 0.85)",
          fontSize: "0.84rem",
          lineHeight: 1.55,
          borderRadius: 0,
        }}
        codeTagProps={{
          style: {
            fontFamily: "'JetBrains Mono', monospace",
          },
        }}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  );
};

const MarkdownRenderer = ({ content }) => {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const rawCode = String(children).replace(/\n$/, "");
            // Fenced ya multi-line code ko syntax block me aur single-line ko inline code me dikhate hain
            const isBlock = Boolean(match) || rawCode.includes("\n");

            if (isBlock) {
              return <CodeBlock language={match?.[1]} value={rawCode} />;
            }

            return (
              <code className="md-inline-code" {...props}>
                {children}
              </code>
            );
          },
          table({ children }) {
            return (
              <div className="md-table-wrap">
                <table>{children}</table>
              </div>
            );
          },
          img({ src, alt }) {
            return <MarkdownImage src={src} alt={alt} />;
          },
          a({ href, children }) {
            const childText = React.Children.toArray(children)
              .map((child) => (typeof child === "string" ? child : ""))
              .join("")
              .trim();
            const isImageUrl =
              typeof href === "string" &&
              (/\.(png|jpe?g|webp)(\?.*)?$/i.test(href) ||
                (href.includes("ik.imagekit.io/") &&
                  href.includes("/aurora-generated/")));

            // Agar AI ne image URL ko plain link bana diya ho tab bhi inline image hi render kar rahe hain
            if (isImageUrl && childText === href) {
              return <MarkdownImage src={href} alt="Generated Image" />;
            }

            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content || ""}
      </ReactMarkdown>
    </div>
  );
};

export default MarkdownRenderer;
