import {configure} from '@solidjs/testing-library'
import {flush, resetErrorHalt} from 'solid-js'
import {afterEach} from 'vitest'

configure({eventWrapper: (dispatch) => flush(dispatch)})
afterEach(() => resetErrorHalt())
