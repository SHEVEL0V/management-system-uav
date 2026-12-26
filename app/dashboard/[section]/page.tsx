import DashboardSection from "@/features/dashboard/components/dashboard-section";

export default function DashboardSectionRoute({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return <DashboardSection params={params} />;
}
