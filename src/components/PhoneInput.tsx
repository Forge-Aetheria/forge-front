import { forwardRef } from 'react'
import type { ComponentType } from 'react'

import TextField from '@mui/material/TextField'
import type { TextFieldProps } from '@mui/material/TextField'

import { formatPhoneInput } from '@/utils/phone'
import type { PhoneMode } from '@/utils/phone'

type PhoneInputProps = Omit<TextFieldProps, 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  value?: string
  onChange: (value: string) => void
  mode?: PhoneMode
  textFieldComponent?: ComponentType<TextFieldProps>
}

const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  {
    value = '',
    onChange,
    mode = 'VE',
    textFieldComponent: Field = TextField,
    disabled,
    inputRef,
    placeholder,
    slotProps,
    ...props
  },
  ref
) {
  const htmlInput = slotProps?.htmlInput

  return (
    <Field
      {...props}
      type='tel'
      value={value}
      disabled={disabled}
      inputRef={inputRef ?? ref}
      placeholder={placeholder ?? (mode === 'INTERNATIONAL' ? '+1 206 555-0199' : '0412-1234567')}
      onChange={event => {
        if (!disabled) onChange(formatPhoneInput(event.target.value, mode))
      }}
      slotProps={{
        ...slotProps,
        htmlInput: ownerState => ({
          ...(typeof htmlInput === 'function' ? htmlInput(ownerState) : htmlInput),
          inputMode: 'tel',
          autoComplete: 'tel'
        })
      }}
    />
  )
})

export default PhoneInput
