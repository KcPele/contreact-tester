"use client";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { ComprehensiveCaseCategory } from "@/lib/testing/comprehensive-cases";
import type { GenerationCategory } from "@/lib/testing/generation/types";

const caseOptions: Array<{
  value: ComprehensiveCaseCategory;
  label: string;
  description: string;
}> = [
  { value: "baseline", label: "Baseline behavior", description: "Happy path, documented statuses, examples, and response contracts." },
  { value: "authentication", label: "Authentication", description: "Missing-credential rejection when this backend has an auth flow." },
  { value: "required-inputs", label: "Required inputs", description: "Omit each required path, query, header, cookie, and body field separately." },
  { value: "valid-boundaries", label: "Valid boundaries", description: "Representative, enum, exact-limit, nullable, and composition-valid values." },
  { value: "invalid-boundaries", label: "Invalid boundaries", description: "Wrong types, malformed formats, outside limits, and invalid collection shapes." },
];

const valueOptions: Array<{
  value: GenerationCategory;
  label: string;
  description: string;
}> = [
  { value: "representative", label: "Representative", description: "Examples, defaults, and safe seeded representative values." },
  { value: "enum-const", label: "Enums & constants", description: "Every bounded choice plus values outside the allowed set." },
  { value: "string-edge", label: "String edges", description: "Empty, whitespace, Unicode, emoji, control, and length limits." },
  { value: "format", label: "Formats", description: "Valid and invalid UUID, date, email, URI, and IP values." },
  { value: "numeric-boundary", label: "Numeric boundaries", description: "Minimum, maximum, exclusivity, multiples, zero, and negatives." },
  { value: "boolean-null", label: "Boolean & null", description: "True, false, nullable, and invalid null cases." },
  { value: "type-mutation", label: "Wrong types", description: "Schema-invalid primitive and composite type substitutions." },
  { value: "array-boundary", label: "Array boundaries", description: "Empty, item limits, duplicates, and uniqueness." },
  { value: "object-boundary", label: "Object boundaries", description: "Required/optional fields, property limits, and additional properties." },
  { value: "composition", label: "Schema composition", description: "Safely representable allOf, anyOf, and oneOf branches." },
];

function SwitchField({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </Field>
  );
}

export function TestGenerationCategoryFields({
  caseCategories,
  valueCategories,
  onCaseCategoryChange,
  onValueCategoryChange,
}: {
  caseCategories: Record<ComprehensiveCaseCategory, boolean>;
  valueCategories: Record<GenerationCategory, boolean>;
  onCaseCategoryChange: (category: ComprehensiveCaseCategory, enabled: boolean) => void;
  onValueCategoryChange: (category: GenerationCategory, enabled: boolean) => void;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <FieldSet>
        <FieldLegend>Case groups</FieldLegend>
        <FieldDescription>Choose the kinds of reusable cases to create.</FieldDescription>
        <FieldGroup>
          {caseOptions.map((option) => (
            <SwitchField
              key={option.value}
              id={`case-category-${option.value}`}
              label={option.label}
              description={option.description}
              checked={caseCategories[option.value]}
              onCheckedChange={(checked) => onCaseCategoryChange(option.value, checked)}
            />
          ))}
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>OpenAPI value coverage</FieldLegend>
        <FieldDescription>Fine-tune which schema-derived values are included.</FieldDescription>
        <FieldGroup>
          {valueOptions.map((option) => (
            <SwitchField
              key={option.value}
              id={`value-category-${option.value}`}
              label={option.label}
              description={option.description}
              checked={valueCategories[option.value]}
              onCheckedChange={(checked) => onValueCategoryChange(option.value, checked)}
            />
          ))}
        </FieldGroup>
      </FieldSet>
    </div>
  );
}
