import { Header } from "@/components/shell";
import { required } from "@/server/viewer";
import { Account } from "@/components/forms";
export default async function Page() {
  const user = await required();
  return (
    <>
      <Header name={user.name} />
      <main id="main" className="panel narrow">
        <h1>Account</h1>
        <p>
          {user.name} · {user.email}
        </p>
        <Account />
      </main>
    </>
  );
}
