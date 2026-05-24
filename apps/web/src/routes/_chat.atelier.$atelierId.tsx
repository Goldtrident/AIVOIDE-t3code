import { createFileRoute } from "@tanstack/react-router";

import { AtelierView } from "../components/atelier/AtelierView";
import { AtelierId } from "../components/atelier/lib/atelierIds";
import { SidebarInset } from "../components/ui/sidebar";

function AtelierRouteView() {
  const { atelierId: rawAtelierId } = Route.useParams();
  const atelierId = AtelierId.make(rawAtelierId);

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground md:h-dvh">
      <AtelierView atelierId={atelierId} />
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/atelier/$atelierId")({
  component: AtelierRouteView,
});
