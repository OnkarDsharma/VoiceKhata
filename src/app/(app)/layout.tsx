import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Shell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Shell>
      <Gate>{children}</Gate>
    </Shell>
  );
}
