import { redirect } from "next/navigation";
import { getKitchenSession, hasRole } from "@/lib/auth/kitchen-auth";
import InvoicesClient from "./invoices-client";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  const session = await getKitchenSession().catch(() => null);
  if (!session) redirect("/cocina/login?next=/admin/facturas");
  if (!hasRole(session, ["admin"])) redirect("/cocina");
  return <InvoicesClient />;
}
