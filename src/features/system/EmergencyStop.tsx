import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { OctagonX } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useOwnerSession } from "../../services/apiClient";
import { publishingApi } from "../../services/publishingApi";

export function EmergencyStop() {
  const authorized = useOwnerSession();
  return (
    <Card className="system-panel system-emergency">
      <h2><OctagonX size={20} />Emergency Stop</h2>
      {authorized
        ? <EmergencyStopControls />
        : <p>Nashrni boshqarish uchun <Link to="/settings">Settings</Link> orqali egasi sifatida kiring.</p>}
    </Card>
  );
}

function EmergencyStopControls() {
  const [policy, setPolicy] = useState<Awaited<ReturnType<typeof publishingApi.policy>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const requestVersion = useRef(0);

  useEffect(() => {
    const version = ++requestVersion.current;
    let active = true;
    publishingApi.policy().then(
      (value) => { if (active && requestVersion.current === version) setPolicy(value); },
      () => { if (active && requestVersion.current === version) setError("Nashr siyosatini yuklab bo‘lmadi."); },
    );
    return () => { active = false; };
  }, [reload]);

  async function change(stopped: boolean) {
    requestVersion.current += 1;
    setBusy(true);
    setError("");
    try {
      setPolicy(await publishingApi.setStop(stopped, stopped ? undefined : policy?.revision));
    } catch {
      setPolicy(undefined);
      setError("So‘rov tasdiqlanmadi. Siyosat holatini qayta tekshiring.");
      setReload((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p role="status">{policy
        ? policy.emergencyStop ? "Yangi nashrlar to‘xtatilgan." : "Favqulodda to‘xtatish faol emas."
        : "Nashr siyosati tekshirilmoqda."}</p>
      <p>Provayderga yuborilgan urinishlar Atlas Inbox’da kuzatiladi. Nashrga ruxsatni tiklash avtomatik nashrni yoqmaydi.</p>
      {error && <p role="alert">{error}</p>}
      {policy?.emergencyStop
        ? <Button variant="secondary" disabled={busy} onClick={() => void change(false)}>Nashrga ruxsatni tiklash</Button>
        : <Button variant="secondary" disabled={busy} onClick={() => void change(true)}>Nashrni to‘xtatish</Button>}
    </>
  );
}
