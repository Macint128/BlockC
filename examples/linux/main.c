#include <stdio.h>

int main(void)
{
    int value = 42;
    int *pointer = &value;
    printf("BlockC Linux C: %d\n", *pointer);
    return 0;
}
