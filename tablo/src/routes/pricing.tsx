import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/pricing")({
  component: () => <WebsitePage page="pricing" />,
});
