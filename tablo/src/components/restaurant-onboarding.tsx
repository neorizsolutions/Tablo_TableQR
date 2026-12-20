import { lazy, Suspense, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";

const Setup = lazy(() => import("./restaurant-setup"));
const staffPath = /^\/(auth|dashboard|admin|inventory|staff|cashier|reports|menu-access)(\/|$)/i;

export function RestaurantGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const path = useLocation({ select: (location) => location.pathname });
  if (path !== "/" && !staffPath.test(path)) return children;
  if (loading) return null;
  if (!user?.onboardingPending || !user.restaurantId) return children;
  return (
    <Suspense fallback={<p role="status">Loading restaurant setup…</p>}>
      <Setup key={user.restaurantId} restaurantId={user.restaurantId} />
    </Suspense>
  );
}
