"use client";
import { useEffect, useRef } from "react";
import { AppProvider, useApp, type View } from "./store";
import Stage from "./Stage";
import { SoconnLogo } from "./SoconnLogo";
import Login from "./screens/Login";
import Home from "./screens/Home";
import Groups from "./screens/Groups";
import GroupView from "./screens/GroupView";
import GroupForm from "./screens/GroupForm";
import ExpenseEdit from "./screens/ExpenseEdit";
import ExpenseView from "./screens/ExpenseView";
import Settle from "./screens/Settle";
import People from "./screens/People";
import PersonView from "./screens/PersonView";
import ActivityView from "./screens/ActivityView";
import Insights from "./screens/Insights";
import You from "./screens/You";

function Screen({ view }: { view: View }) {
  switch (view.name) {
    case "groups": return <Groups />;
    case "group": return <GroupView key={view.id} id={view.id} />;
    case "groupForm": return <GroupForm key={view.id} id={view.id} />;
    case "expense": return <ExpenseView key={view.id} id={view.id} />;
    case "settle": return <Settle {...view} />;
    case "people": return <People />;
    case "person": return <PersonView key={view.id} id={view.id} />;
    case "activity": return <ActivityView />;
    case "insights": return <Insights />;
    case "you": return <You />;
    default: return <Home />;
  }
}
// Screens where adding an expense makes sense have the "Swipe up to add" strip.
const DOCKED = new Set(["home", "groups", "group", "people", "person", "activity", "expense"]);
function Shell() {
  const { view } = useApp();
  // Adding and editing happen around whatever screen you were on, so keep showing it.
  const last = useRef<View>({ name: "home" });
  const base: View = view.name !== "expenseForm" ? view : view.id && last.current.name === "home" ? { name: "expense", id: view.id } : last.current;
  useEffect(() => { last.current = base; });
  return <>
    <Stage base={base} dock={DOCKED.has(base.name)}><Screen view={base} /><footer className="foot"><span>Made by</span><SoconnLogo height={14} /></footer></Stage>
    {view.name === "expenseForm" && view.id && <ExpenseEdit key={view.id} id={view.id} />}
  </>;
}
const Loading = () => <div className="stage"><div className="paper"><main className="page" aria-busy="true" aria-label="Loading"><div className="stack" style={{ paddingTop: 60 }}><div className="skeleton" style={{ height: 180 }} /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div></main></div></div>;
export default function App() {
  return <AppProvider loading={<Loading />} signedOut={(onIn) => <Login onIn={onIn} />}><Shell /></AppProvider>;
}
