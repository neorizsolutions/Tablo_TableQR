import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/website/website";
export const Route = createFileRoute("/features/$slug")({ component: Detail });
function Detail() {
  const { slug } = Route.useParams();
  return <WebsitePage page="features" slug={slug} />;
}
