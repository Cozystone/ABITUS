import { AuthForm } from "../AuthForm";
import { loginAction } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; shareAgain?: string }> }) {
  const { next, shareAgain } = await searchParams;
  return <AuthForm mode="login" action={loginAction} next={next} notice={shareAgain ? "Log in, then share the photo again — files cannot be kept across login." : undefined} />;
}
