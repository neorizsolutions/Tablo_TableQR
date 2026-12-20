import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/privacy")({
  component: () => <WebsitePage page="privacy" />,
});
