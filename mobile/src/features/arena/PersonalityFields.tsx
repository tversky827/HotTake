import { View } from 'react-native';
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form';
import { Chip, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useArenaCategories } from './hooks';

type Base = { publicRole: string; affiliation: string; links: string[]; categoryIds: number[] };

/** Shared fields for the application and the edit-profile form. */
export function PersonalityFields<T extends FieldValues & Base>({ control }: { control: Control<T> }) {
  const cats = useArenaCategories();
  return (
    <>
      <Controller
        control={control}
        name={'publicRole' as Path<T>}
        render={({ field, fieldState }) => (
          <TextField
            testID="personality-role"
            label="Public role"
            placeholder="Sports radio host"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            maxLength={80}
            hint="Shown next to your name on every take."
          />
        )}
      />
      <Controller
        control={control}
        name={'affiliation' as Path<T>}
        render={({ field, fieldState }) => (
          <TextField
            label="Affiliation (optional)"
            placeholder="Show, outlet, company or team"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            maxLength={80}
          />
        )}
      />
      <Controller
        control={control}
        name={'categoryIds' as Path<T>}
        render={({ field, fieldState }) => {
          const value = (field.value ?? []) as number[];
          return (
            <View style={{ gap: spacing.sm }}>
              <Text variant="caption" tone="secondary">
                Your Arena categories (up to 5)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {(cats.data ?? []).map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    selected={value.includes(c.id)}
                    onPress={() => field.onChange(value.includes(c.id) ? value.filter((x) => x !== c.id) : [...value, c.id])}
                  />
                ))}
              </View>
              {fieldState.error ? (
                <Text variant="caption" tone="danger">
                  {fieldState.error.message}
                </Text>
              ) : null}
            </View>
          );
        }}
      />
      <Controller
        control={control}
        name={'links' as Path<T>}
        render={({ field, fieldState }) => {
          const value = (field.value ?? []) as string[];
          const rows = value.length < 5 && value.every((v) => v.trim()) ? [...value, ''] : value;
          const errs = fieldState.error as unknown as Array<{ message?: string } | undefined> | undefined;
          return (
            <View style={{ gap: spacing.sm }}>
              <Text variant="caption" tone="secondary">
                Official links (website, show page, verified social accounts)
              </Text>
              {rows.map((v, i) => (
                <TextField
                  key={i}
                  placeholder="https://"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  value={v}
                  onChangeText={(t) => {
                    const next = [...rows];
                    next[i] = t;
                    field.onChange(next.filter((x, j) => x.trim() !== '' || j === next.length - 1).slice(0, 5));
                  }}
                  error={Array.isArray(errs) ? errs[i]?.message : undefined}
                />
              ))}
            </View>
          );
        }}
      />
    </>
  );
}

export { toLinks } from './personalityLinks';
