import { Link, Redirect, Route, Switch } from "wouter";
import { AvatarMenu } from "@/components/AvatarMenu";
import { EditFailures } from "@/components/EditFailures";
import { ScreenChanges } from "@/components/ScreenChanges";
import { usersById } from "@/sync/selectors";
import { useData, useEngine, useSyncState } from "@/sync/react";
import { CalendarScreen } from "@/screens/CalendarScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { LoginScreen } from "@/screens/LoginScreen";
import { NotFoundScreen } from "@/screens/NotFoundScreen";
import { PlayerScreen } from "@/screens/PlayerScreen";
import { RegisterScreen } from "@/screens/RegisterScreen";
import { SessionScreen } from "@/screens/SessionScreen";
import { SettingsScreen } from "@/screens/SettingsScreen";

export function App() {
  const { data, signedOut, checked } = useSyncState();
  if (signedOut) return <SignedOutApp />;
  if (data) return <SignedInApp />;
  return checked ? <CouldNotLoad /> : null;
}

function SignedOutApp() {
  return (
    <main className="auth-shell">
      <section className="auth-editorial">
        <div className="brand-blob">P</div>
        <Switch>
          <Route path="/login">
            <LoginScreen />
          </Route>
          <Route path="/register">
            <RegisterScreen />
          </Route>
          <Route>
            <Redirect to="/login" replace />
          </Route>
        </Switch>
      </section>
    </main>
  );
}

function SignedInApp() {
  const data = useData();
  return (
    <>
      <ScreenChanges />
      <nav className="app-nav">
        <Link className="brand-link" href="/" aria-label="Dashboard">
          <div className="brand-blob">P</div>
        </Link>
        <AvatarMenu userId={data.me.id} name={usersById(data).get(data.me.id)?.name ?? ""} />
      </nav>
      <Switch>
        <Route path="/">
          <HomeScreen />
        </Route>
        <Route path="/calendar">
          <CalendarScreen />
        </Route>
        <Route path="/sessions/:id">{({ id }) => <SessionScreen key={id} id={id} />}</Route>
        <Route path="/players/:id">{({ id }) => <PlayerScreen key={id} id={id} />}</Route>
        <Route path="/settings">
          <SettingsScreen />
        </Route>
        <Route path="/login">
          <Redirect to="/" replace />
        </Route>
        <Route path="/register">
          <Redirect to="/" replace />
        </Route>
        <Route>
          <NotFoundScreen />
        </Route>
      </Switch>
      <EditFailures />
    </>
  );
}

/** Only when there's nothing on this device to show. */
function CouldNotLoad() {
  const engine = useEngine();
  return (
    <main className="shell">
      <div className="empty">
        Push couldn&apos;t load. Check your connection.
        <button type="button" className="btn full" onClick={() => void engine.sync()}>
          Try again
        </button>
      </div>
    </main>
  );
}
