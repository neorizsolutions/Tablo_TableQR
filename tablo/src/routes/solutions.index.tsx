import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/solutions/")({
  component: () => <WebsitePage page="solutions" />,
});
