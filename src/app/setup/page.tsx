import { Header } from "@/components/shell";
import { Setup } from "@/components/forms";
import { required } from "@/server/viewer";
import { voiceEnabled } from "@/server/voice";
import { configured } from "@/server/model";
export default async function Page() {
  const user = await required();
  return (
    <>
      <Header name={user.name} />
      <main id="main" className="narrow panel">
        <Setup voice={voiceEnabled()} ai={configured()} />
      </main>
    </>
  );
}
