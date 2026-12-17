import type { Command } from "@commander-js/extra-typings"

export const registerApplicationCommand = (program: Command): void => {
  program.command("app").description("Open the ModelDock app")
    .command("open").description("Show the ModelDock window, or with the CLI only, open the app in a browser")
    .action(() => import("./application-runtime").then(({ openApplication }) => openApplication()))
}
