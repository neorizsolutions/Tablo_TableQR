import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/customer-stories")({
  component: () => <WebsitePage page="customer-stories" />,
});
