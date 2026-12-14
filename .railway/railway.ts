import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "murekast";
export default defineRailway(() => {
  const murekast = service("murekast", {
    source: github("Shiaulis/murekast", { branch: "main", checkSuites: false }),
    build: { buildCommand: "npm run build", buildEnvironment: "V3", builder: "RAILPACK" },
    start: "npm start",
    healthcheck: "/healthz",
    replicas: { "europe-west4-drams3a": 1 },
    domains: ["murekast.telbin.dev"],
  });

  return project("murekast", {
    variables: { managed: false },
    resources: [murekast],
  });
});
