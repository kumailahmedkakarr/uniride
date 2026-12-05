import { SafetyPage } from "@/components/user/safety-page";
export const metadata = { title: "Safety center" };
export default function Page() { return <SafetyPage contactsHref="/passenger/emergency-contacts" />; }
