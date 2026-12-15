import { CollectionState } from "@/components/workspace-ui";
import { getOutlets, getIngredients } from "@/services/inventory";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Factory,
  Truck,
  ArrowRightLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Plus,
  Layers,
  Sparkles,
  Store,
  DollarSign,
  TrendingDown,
} from "lucide-react";
import { formatINR } from "@/lib/mock-data";
import {
  centralKitchenApi,
  type CentralProductionBatch,
  type OutletStockTransfer,
  type MenuPublishPreview,
} from "@/services/central-kitchen";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export function CentralKitchenManager({ restaurantId }: { restaurantId: string }) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"production" | "transfers" | "menu-publish">(
    "production",
  );

  // New batch modal state
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [recipeName, setRecipeName] = useState("");
  const [targetQuantity, setTargetQuantity] = useState(1);
  const [unit, setUnit] = useState("kg");
  const [unitCost, setUnitCost] = useState(0);

  // Dispatch modal state
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [dispatchItemName, setDispatchItemName] = useState("");
  const [dispatchQty, setDispatchQty] = useState(10);
  const [destinationOutlet, setDestinationOutlet] = useState("");

  // Receive modal state
  const [receivingTransfer, setReceivingTransfer] = useState<OutletStockTransfer | null>(null);
  const [receivedQty, setReceivedQty] = useState(10);
  const [discrepancyReason, setDiscrepancyReason] = useState("");

  // Menu publish modal state
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [publishPreview, setPublishPreview] = useState<MenuPublishPreview | null>(null);
  const [targetOutlets, setTargetOutlets] = useState<string[]>([]);
  const [publishBusy, setPublishBusy] = useState(false);
  const [ingredientId, setIngredientId] = useState("");
  const [dispatchCost, setDispatchCost] = useState(0);
  const outletsQuery = useQuery({
    queryKey: ["inventory_outlets", restaurantId],
    queryFn: () => getOutlets(restaurantId),
  });
  const ingredientsQuery = useQuery({
    queryKey: ["ingredients", restaurantId],
    queryFn: () => getIngredients(restaurantId),
  });
  const outlets = outletsQuery.data ?? [];
  const selectedIngredient = ingredientsQuery.data?.find((item) => item.id === ingredientId);

  // Queries
  const batchesQuery = useQuery({
    queryKey: ["central-batches", restaurantId],
    queryFn: () => centralKitchenApi.getProductionBatches(restaurantId),
  });

  const transfersQuery = useQuery({
    queryKey: ["central-transfers", restaurantId],
    queryFn: () => centralKitchenApi.getTransfers(),
  });

  // Mutations
  const createBatchMutation = useMutation({
    mutationFn: () =>
      centralKitchenApi.createProductionBatch({
        restaurantId,
        recipeName,
        targetQuantity,
        unit,
        unitProductionCost: unitCost,
      }),
    onError: (error: Error) => toast.error(error.message),
    onSuccess: () => {
      toast.success("Central production batch recorded successfully!");
      setIsBatchModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["central-batches", restaurantId] });
    },
  });

  const dispatchTransferMutation = useMutation({
    mutationFn: () =>
      centralKitchenApi.dispatchOutletTransfer({
        sourceKitchenId: restaurantId,
        destinationOutletId: destinationOutlet,
        ingredientId,
        itemName: selectedIngredient?.name || dispatchItemName,
        quantityDispatched: dispatchQty,
        unit: selectedIngredient?.baseUnit || "kg",
        unitCost: dispatchCost,
      }),
    onError: (error: Error) => toast.error(error.message),
    onSuccess: () => {
      toast.success("Stock transfer dispatched to outlet!");
      setIsDispatchModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["central-transfers", restaurantId] });
    },
  });

  const receiveTransferMutation = useMutation({
    mutationFn: () =>
      centralKitchenApi.receiveOutletTransfer({
        transferId: receivingTransfer!.transferId,
        quantityReceived: receivedQty,
        discrepancyReason: discrepancyReason.trim() || undefined,
      }),
    onError: (error: Error) => toast.error(error.message),
    onSuccess: (data) => {
      if (data.shortageQuantity > 0) {
        toast.warning(
          `Transfer received with ${data.shortageQuantity} kg shortage. Loss variance of ${formatINR(data.varianceLossCost)} recorded.`,
        );
      } else {
        toast.success("Transfer received in full without shortages!");
      }
      setReceivingTransfer(null);
      void queryClient.invalidateQueries({ queryKey: ["central-transfers", restaurantId] });
    },
  });

  const loadPublishPreview = async () => {
    if (!targetOutlets.length || publishBusy) return;
    setPublishBusy(true);
    try {
      const preview = await centralKitchenApi.previewMenuPublish({
        centralRestaurantId: restaurantId,
        targetOutletIds: targetOutlets,
      });
      setPublishPreview(preview);
      setIsPublishModalOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not preview catalogue");
    } finally {
      setPublishBusy(false);
    }
  };

  const executePublishMutation = useMutation({
    mutationFn: () =>
      centralKitchenApi.executeMenuPublish({
        centralRestaurantId: restaurantId,
        targetOutletIds: publishPreview?.targetOutletIds ?? [],
        itemOverrides: publishPreview?.overridesPreview ?? [],
      }),
    onError: (error: Error) => toast.error(error.message),
    onSuccess: (res) => {
      toast.success(`Published catalog updates across ${res.outletsUpdatedCount} outlets!`);
      setIsPublishModalOpen(false);
    },
  });

  return (
    <div className="space-y-6">
      {/* Header and Tab Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-border bg-card p-6 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Factory className="h-6 w-6 text-primary" />
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Central kitchen</h2>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Produce semi-finished dish bases, dispatch transfers to outlets with shortage
            reconciliation, and manage multi-outlet menu catalogs.
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === "production" ? "default" : "outline"}
            onClick={() => setActiveTab("production")}
            className="text-xs gap-1.5"
          >
            <Layers className="h-3.5 w-3.5" /> Production Batches
          </Button>
          <Button
            size="sm"
            variant={activeTab === "transfers" ? "default" : "outline"}
            onClick={() => setActiveTab("transfers")}
            className="text-xs gap-1.5"
          >
            <Truck className="h-3.5 w-3.5" /> Outlet Transfers
          </Button>
          <Button
            size="sm"
            variant={activeTab === "menu-publish" ? "default" : "outline"}
            onClick={() => setActiveTab("menu-publish")}
            className="text-xs gap-1.5"
          >
            <Store className="h-3.5 w-3.5" /> Menu Publishing
          </Button>
        </div>
      </div>

      {/* Tab 1: Production Batches */}
      {activeTab === "production" && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base">Central production</h3>
              <p className="text-xs text-muted-foreground">
                Standardized recipe batches produced for outlet dispatches.
              </p>
            </div>
            <Button size="sm" onClick={() => setIsBatchModalOpen(true)} className="text-xs gap-1.5">
              <Plus className="h-3.5 w-3.5" /> New Production Batch
            </Button>
          </div>

          <CollectionState
            loading={batchesQuery.isLoading}
            error={batchesQuery.isError}
            empty={!batchesQuery.data?.length}
            noun="production batches"
            retry={() => void batchesQuery.refetch()}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-2">
            {(batchesQuery.data || []).map((batch) => (
              <div
                key={batch.id}
                className="rounded-2xl border border-border bg-secondary/20 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-xs font-bold text-muted-foreground">
                    {batch.batchCode}
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      batch.status === "Completed"
                        ? "bg-primary/10 text-primary"
                        : "bg-warning/10 text-warning"
                    }
                  >
                    {batch.status}
                  </Badge>
                </div>
                <h4 className="font-semibold text-sm">{batch.recipeName}</h4>
                <div className="flex justify-between text-xs text-muted-foreground pt-1 border-t border-border/60">
                  <span>Target Yield</span>
                  <span className="font-medium text-foreground">
                    {batch.targetQuantity} {batch.unit}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Unit Cost</span>
                  <span className="font-medium text-foreground">
                    {formatINR(batch.unitProductionCost)} / {batch.unit}
                  </span>
                </div>
                <div className="flex justify-between text-xs font-semibold pt-1 text-primary">
                  <span>Total Batch Cost</span>
                  <span>{formatINR(batch.totalCost)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: Outlet Stock Transfers */}
      {activeTab === "transfers" && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base">Outlet transfers</h3>
              <p className="text-xs text-muted-foreground">
                Trace in-transit transfers, detect delivery shortages, and reconcile cost variances.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => setIsDispatchModalOpen(true)}
              className="text-xs gap-1.5"
            >
              <Truck className="h-3.5 w-3.5" /> Dispatch to Outlet
            </Button>
          </div>

          <CollectionState
            loading={transfersQuery.isLoading}
            error={transfersQuery.isError}
            empty={!transfersQuery.data?.length}
            noun="stock transfers"
            retry={() => void transfersQuery.refetch()}
          />
          <div className="space-y-3 pt-2">
            {(transfersQuery.data || []).map((trf) => (
              <div
                key={trf.transferId}
                className="rounded-2xl border border-border bg-secondary/15 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">{trf.transferCode}</span>
                    <Badge
                      variant="outline"
                      className={
                        trf.status === "FullyReceived"
                          ? "bg-primary/10 text-primary"
                          : trf.status === "PartiallyReceived"
                            ? "bg-warning/10 text-warning"
                            : "bg-primary/10 text-primary"
                      }
                    >
                      {trf.status === "PartiallyReceived"
                        ? `Shortage (${trf.shortageQuantity} kg)`
                        : trf.status}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold">{trf.itemName}</p>
                  <p className="text-xs text-muted-foreground">
                    Dispatched: {trf.quantityDispatched} kg ({formatINR(trf.dispatchedCost)}) ·
                    Received: {trf.quantityReceived} kg ({formatINR(trf.receivedCost)})
                  </p>
                  {trf.discrepancyReason && (
                    <p className="text-xs text-warning font-medium">
                      ⚠️ Shortage note: {trf.discrepancyReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {trf.shortageQuantity > 0 && (
                    <div className="text-right">
                      <span className="text-[11px] text-muted-foreground block">Variance Loss</span>
                      <span className="text-xs font-bold text-destructive">
                        -{formatINR(trf.varianceLossCost)}
                      </span>
                    </div>
                  )}

                  {trf.status === "Dispatched" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReceivingTransfer(trf);
                        setReceivedQty(trf.quantityDispatched);
                        setDiscrepancyReason("");
                      }}
                      className="text-xs gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Receive at Dock
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Head-Office Menu Publishing */}
      {activeTab === "menu-publish" && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base">Menu publishing</h3>
              <p className="text-xs text-muted-foreground">
                Publish master recipes and dishes to branch outlets with localized price and
                availability rules.
              </p>
            </div>
            <Button
              size="sm"
              disabled={!targetOutlets.length || publishBusy}
              onClick={loadPublishPreview}
              className="text-xs gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" /> Preview & Publish Catalog
            </Button>
          </div>

          <CollectionState
            loading={outletsQuery.isLoading}
            error={outletsQuery.isError}
            empty={!outlets.length}
            noun="outlets"
            retry={() => void outletsQuery.refetch()}
          />
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-medium">Choose destination outlets</legend>
            {outlets
              .filter((outlet) => outlet.isActive)
              .map((outlet) => (
                <label
                  key={outlet.id}
                  className="flex min-w-0 items-start gap-3 rounded-xl border p-4"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={targetOutlets.includes(outlet.id)}
                    onChange={(event) =>
                      setTargetOutlets((current) =>
                        event.target.checked
                          ? [...current, outlet.id]
                          : current.filter((id) => id !== outlet.id),
                      )
                    }
                  />
                  <span className="min-w-0">
                    <strong className="block break-words text-sm">{outlet.name}</strong>
                    <span className="text-xs text-muted-foreground">
                      {outlet.address || outlet.code}
                    </span>
                  </span>
                </label>
              ))}
          </fieldset>
        </div>
      )}

      {/* New Batch Modal */}
      <Dialog open={isBatchModalOpen} onOpenChange={setIsBatchModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New Central Production Batch</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <div>
              <label className="block text-xs font-semibold mb-1">Recipe / Base Name</label>
              <Input value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Target Yield</label>
                <Input
                  type="number"
                  value={targetQuantity}
                  onChange={(e) => setTargetQuantity(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Unit</label>
                <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Unit Production Cost (₹)</label>
              <Input
                type="number"
                value={unitCost}
                onChange={(e) => setUnitCost(Number(e.target.value))}
              />
            </div>
            <div className="p-3 rounded-xl bg-primary/5 text-xs text-primary font-semibold flex justify-between">
              <span>Estimated Batch Total:</span>
              <span>{formatINR(targetQuantity * unitCost)}</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsBatchModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                createBatchMutation.isPending ||
                !recipeName.trim() ||
                !unit.trim() ||
                targetQuantity <= 0 ||
                unitCost < 0
              }
              onClick={() => createBatchMutation.mutate()}
            >
              Post Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDispatchModalOpen} onOpenChange={setIsDispatchModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dispatch stock to an outlet</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <label className="grid gap-1 text-sm">
              Ingredient
              <select
                value={ingredientId}
                onChange={(event) => setIngredientId(event.target.value)}
                className="rounded-md border bg-background p-2"
              >
                <option value="">Choose ingredient</option>
                {ingredientsQuery.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.baseUnit})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Destination
              <select
                value={destinationOutlet}
                onChange={(event) => setDestinationOutlet(event.target.value)}
                className="rounded-md border bg-background p-2"
              >
                <option value="">Choose outlet</option>
                {outlets
                  .filter((outlet) => outlet.isActive && !outlet.isCentralKitchen)
                  .map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Quantity ({selectedIngredient?.baseUnit ?? "units"})
              <Input
                type="number"
                min="0.001"
                step="0.001"
                value={dispatchQty}
                onChange={(event) => setDispatchQty(Number(event.target.value))}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Unit cost (₹)
              <Input
                type="number"
                min="0"
                step="0.01"
                value={dispatchCost}
                onChange={(event) => setDispatchCost(Number(event.target.value))}
              />
            </label>
            <CollectionState
              error={ingredientsQuery.isError || outletsQuery.isError}
              noun="dispatch options"
              retry={() => {
                void ingredientsQuery.refetch();
                void outletsQuery.refetch();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDispatchModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                !selectedIngredient ||
                !destinationOutlet ||
                dispatchQty <= 0 ||
                dispatchCost < 0 ||
                dispatchTransferMutation.isPending
              }
              onClick={() => dispatchTransferMutation.mutate()}
            >
              Dispatch stock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receive Transfer Modal */}
      <Dialog
        open={!!receivingTransfer}
        onOpenChange={(open) => !open && setReceivingTransfer(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Receive Transfer at Outlet Dock</DialogTitle>
          </DialogHeader>
          {receivingTransfer && (
            <div className="space-y-3 py-2 text-sm">
              <p className="text-xs text-muted-foreground">
                Item: <strong>{receivingTransfer.itemName}</strong> · Dispatched:{" "}
                <strong>{receivingTransfer.quantityDispatched} kg</strong>
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Physical Quantity Received (kg)
                </label>
                <Input
                  type="number"
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(Number(e.target.value))}
                />
              </div>

              {receivedQty < receivingTransfer.quantityDispatched && (
                <div className="p-3 rounded-xl bg-warning/10 border border-warning/30 text-warning text-xs space-y-1">
                  <p className="font-bold flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                    Shortage Detected:{" "}
                    {(receivingTransfer.quantityDispatched - receivedQty).toFixed(1)} kg
                  </p>
                  <p>
                    Estimated variance loss:{" "}
                    <strong>
                      {formatINR(
                        ((receivingTransfer.quantityDispatched - receivedQty) *
                          receivingTransfer.dispatchedCost) /
                          receivingTransfer.quantityDispatched,
                      )}
                    </strong>
                  </p>
                  <label className="block font-semibold pt-1">Discrepancy Audit Reason</label>
                  <Input
                    placeholder="e.g. Broken container seal, transit spillage"
                    value={discrepancyReason}
                    onChange={(e) => setDiscrepancyReason(e.target.value)}
                    className="text-xs"
                  />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceivingTransfer(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                receiveTransferMutation.isPending ||
                receivedQty < 0 ||
                receivedQty > (receivingTransfer?.quantityDispatched ?? 0) ||
                (receivedQty < (receivingTransfer?.quantityDispatched ?? 0) &&
                  !discrepancyReason.trim())
              }
              onClick={() => receiveTransferMutation.mutate()}
            >
              Confirm Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Menu Publish Modal */}
      <Dialog open={isPublishModalOpen} onOpenChange={setIsPublishModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Head-Office Multi-Outlet Menu Publishing</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p className="text-xs text-muted-foreground">
              Review master item definitions and set branch-specific price overrides before
              broadcasting.
            </p>

            <p className="text-xs text-muted-foreground">
              {publishPreview?.targetOutletIds.length ?? 0} destination outlets ·{" "}
              {publishPreview?.overridesPreview.length ?? 0} menu items
            </p>
            <div className="max-h-[50dvh] space-y-2 overflow-y-auto">
              {publishPreview?.overridesPreview.map((item, index) => (
                <label
                  key={item.menuItemId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <span className="text-sm">
                    <strong className="block">{item.itemName}</strong>
                    <span className="text-xs text-muted-foreground">
                      Master price {formatINR(item.centralPrice)}
                    </span>
                  </span>
                  <Input
                    aria-label={`Outlet price for ${item.itemName}`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Use master price"
                    className="w-36"
                    value={item.outletPriceOverride ?? ""}
                    onChange={(event) =>
                      setPublishPreview(
                        (current) =>
                          current && {
                            ...current,
                            overridesPreview: current.overridesPreview.map((row, rowIndex) =>
                              rowIndex === index
                                ? {
                                    ...row,
                                    outletPriceOverride:
                                      event.target.value === ""
                                        ? undefined
                                        : Number(event.target.value),
                                  }
                                : row,
                            ),
                          },
                      )
                    }
                  />
                </label>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPublishModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                executePublishMutation.isPending ||
                !publishPreview?.targetOutletIds.length ||
                publishPreview.overridesPreview.some(
                  (item) =>
                    item.outletPriceOverride != null &&
                    (!Number.isFinite(item.outletPriceOverride) || item.outletPriceOverride < 0),
                )
              }
              onClick={() => executePublishMutation.mutate()}
            >
              Publish to {publishPreview?.targetOutletIds.length ?? 0} outlets
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
