import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { InterestForm } from "@/components/interests/interest-form";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("interests"))("newTitle") };
}

/** FR-4.3 create a saved interest. The map starts at the user's saved area, if any. */
export default async function NewInterestPage() {
  const [t, supabase] = await Promise.all([getTranslations("interests"), createClient()]);
  const { data } = await supabase.rpc("my_location");
  const here = data?.[0];

  return (
    <>
      <PageBanner title={t("newTitle")} subtitle={t("newSubtitle")} />
      <div className="px-4 py-6 md:px-8">
        <InterestForm initialCentre={here?.lat != null && here?.lng != null ? { lat: here.lat, lng: here.lng } : null} />
      </div>
    </>
  );
}
