import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/resources/$slug")({ component: Detail });
function Detail() {
  const { slug } = Route.useParams();
  return <WebsitePage page="resources" slug={slug} />;
}
