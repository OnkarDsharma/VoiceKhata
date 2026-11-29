import { Shell } from "@/components/Shell";
import { Hydrate } from "@/components/ui";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Shell>
      <Hydrate>{children}</Hydrate>
    </Shell>
  );
}
