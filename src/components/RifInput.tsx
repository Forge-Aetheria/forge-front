import { forwardRef } from 'react'

import TextField from '@mui/material/TextField'
import type { TextFieldProps } from '@mui/material/TextField'

import { formatRifInput } from '@/utils/rifInput'

type RifInputProps = Omit<TextFieldProps, 'value' | 'defaultValue' | 'onChange' | 'type' | 'required'> & {
  value?: string
  onChange: (value: string) => void
}

const RifInput = forwardRef<HTMLInputElement, RifInputProps>(function RifInput(
  { value = '', onChange, disabled, inputRef, placeholder = 'J-XXXXXXXX-X', slotProps, ...props },
  ref
) {
  const htmlInput = slotProps?.htmlInput

  return (
    <TextField
      {...props}
      value={value}
      disabled={disabled}
      inputRef={inputRef ?? ref}
      placeholder={placeholder}
      onChange={event => {
        if (!disabled) onChange(formatRifInput(event.target.value))
      }}
      slotProps={{
        ...slotProps,
        htmlInput: ownerState => ({
          ...(typeof htmlInput === 'function' ? htmlInput(ownerState) : htmlInput),
          inputMode: 'text'
        })
      }}
    />
  )
})

export default RifInput
