"use client";
import { AppProvider, useApp, type View } from "./store";
import { Icon, holdKeyboard } from "./ui";
import { SoconnLogo } from "./SoconnLogo";
import Login from "./screens/Login";
import Home from "./screens/Home";
import Groups from "./screens/Groups";
import GroupView from "./screens/GroupView";
import GroupForm from "./screens/GroupForm";
import ExpenseForm from "./screens/ExpenseForm";
import ExpenseView from "./screens/ExpenseView";
import Settle from "./screens/Settle";
import People from "./screens/People";
import PersonView from "./screens/PersonView";
import ActivityView from "./screens/ActivityView";
import Insights from "./screens/Insights";
import You from "./screens/You";

const TABS: { view: View; icon: string; label: string; also: string[] }[] = [
  { view: { name: "home" }, icon: "home", label: "Home", also: ["insights", "you"] },
  { view: { name: "groups" }, icon: "groups", label: "Groups", also: ["group", "groupForm"] },
  { view: { name: "people" }, icon: "people", label: "People", also: ["person"] },
  { view: { name: "activity" }, icon: "activity", label: "Activity", also: ["expense"] },
];
function Screen() {
  const { view } = useApp();
  switch (view.name) {
    case "groups": return <Groups />;
    case "group": return <GroupView key={view.id} id={view.id} />;
    case "groupForm": return <GroupForm key={view.id} id={view.id} />;
    case "expense": return <ExpenseView key={view.id} id={view.id} />;
    case "expenseForm": return <ExpenseForm key={view.id ?? "new"} {...view} />;
    case "settle": return <Settle {...view} />;
    case "people": return <People />;
    case "person": return <PersonView key={view.id} id={view.id} />;
    case "activity": return <ActivityView />;
    case "insights": return <Insights />;
    case "you": return <You />;
    default: return <Home />;
  }
}
function Shell() {
  const { view, go } = useApp();
  const tab = (t: (typeof TABS)[number]) => (
    <button key={t.label} className="nav-item" aria-current={view.name === t.view.name || t.also.includes(view.name) ? "page" : undefined} onClick={() => go(t.view)}><Icon name={t.icon} />{t.label}</button>
  );
  const add: View = view.name === "group" ? { name: "expenseForm", groupId: view.id } : view.name === "person" ? { name: "expenseForm", withPerson: view.id } : { name: "expenseForm" };
  if (view.name === "expenseForm") return <div className="shell bare"><main><Screen /></main></div>;
  return (
    <div className="shell">
      <main><Screen /></main>
      <footer className="foot"><span>Made by</span><SoconnLogo height={14} /></footer>
      <nav className="nav" aria-label="Main"><div className="nav-in">
        {TABS.slice(0, 2).map(tab)}
        <button className="nav-add" aria-label="Add expense" onClick={() => { holdKeyboard(); go(add); }}><Icon name="plus" size={26} /></button>
        {TABS.slice(2).map(tab)}
      </div></nav>
    </div>
  );
}
const Loading = () => <main className="page" aria-busy="true" aria-label="Loading"><div className="stack" style={{ paddingTop: 60 }}><div className="skeleton" style={{ height: 180 }} /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div></main>;
export default function App() {
  return <AppProvider loading={<Loading />} signedOut={(onIn) => <Login onIn={onIn} />}><Shell /></AppProvider>;
}
