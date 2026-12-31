import { expect, it } from "@effect/vitest"
import { containsBuilderNode, createBuilder, imageNames, inspectBuilder, removeBuilder } from "@easter-review-desk/image-build/image-build"

it("tags the configured application and backup repositories with the same revision", () => {
  expect(imageNames({ APP_IMAGE: "local/desk", BACKUP_IMAGE: "local/backup" }, "20261231-abc1234")).toEqual([
    "local/desk:20261231-abc1234", "local/backup:20261231-abc1234",
  ])
})

it("isolates Docker builds and recognizes only the exact node owned by the build", () => {
  const name = "rd-temporary"
  expect(createBuilder(name)).toEqual(["buildx", "create", "--driver", "docker-container", "--driver-opt", "default-load=true", "--name", name])
  expect(inspectBuilder(name)).toEqual(["buildx", "inspect", name])
  expect(containsBuilderNode("Name: rd-temporary\nNodes:\n  Name:    rd-temporary0\n", name)).toBe(true)
  for (const other of ["", "Name: rd-temporary", "Name: rd-temporary01", "Endpoint: rd-temporary0", "Name: other0"]) {
    expect(containsBuilderNode(other, name)).toBe(false)
  }
  expect(removeBuilder(name)).toEqual(["buildx", "rm", name])
})
