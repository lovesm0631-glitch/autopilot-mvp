import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { isAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isAdminSession()) redirect("/");
  return <LoginForm />;
}
