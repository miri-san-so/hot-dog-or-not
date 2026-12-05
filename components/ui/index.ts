/**
 * Design system barrel. Import atoms and molecules from "@/components/ui".
 * Organisms live in components/organisms/<feature>/ and are imported from their own paths.
 */
export * from "@/components/ui/atoms";
export * from "@/components/ui/molecules";
export { joinClassNames, type ClassNamePart } from "@/components/ui/class-names";
