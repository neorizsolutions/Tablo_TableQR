import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/book-demo")({
  component: () => <WebsitePage page="book-demo" />,
});
