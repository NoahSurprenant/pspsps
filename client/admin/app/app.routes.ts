import type { Routes } from "@angular/router";
import { DesignsPage } from "./designsPage";
import { LibraryPage } from "./libraryPage";
import { RoomEditorPage } from "./roomEditorPage";
import { RoomListPage } from "./roomListPage";
import { RoomMapPage } from "./roomMapPage";

export const routes: Routes = [
  { path: "", pathMatch: "full", redirectTo: "rooms" },
  { path: "rooms", component: RoomListPage },
  { path: "rooms/map", component: RoomMapPage },
  { path: "rooms/designs", component: DesignsPage },
  { path: "rooms/:id", component: RoomEditorPage },
  { path: "library", component: LibraryPage },
  { path: "**", redirectTo: "rooms" },
];
